(() => {
  const REDFIN_CSV = "../src/redfin_single_family_homes_state.csv";
  const US_TOPO =
    "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json";

  /** Redfin export is UTF-16 with BOM; file is tab-separated (TSV). */
  async function loadRedfinTsv(url) {
    const res = await fetch(url);
    const buf = await res.arrayBuffer();
    const u8 = new Uint8Array(buf);
    let enc = "utf-8";
    if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) enc = "utf-16le";
    else if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) enc = "utf-16be";
    let text = new TextDecoder(enc).decode(buf);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return text;
  }

  /**
   * Redfin shorthand, e.g. "$94K", "$1.2M", "$450,000".
   * @param {string} s
   */
  function parsePriceShorthand(s) {
    if (s == null || typeof s !== "string") return NaN;
    const t = s.trim().replace(/,/g, "");
    const m = t.match(/^\$([\d.]+)\s*([KkMm])?\s*$/);
    if (!m) return NaN;
    let n = Number.parseFloat(m[1]);
    if (!Number.isFinite(n)) return NaN;
    const suf = (m[2] ?? "").toUpperCase();
    if (suf === "K") n *= 1e3;
    if (suf === "M") n *= 1e6;
    return n;
  }

  /** Full state name as in Redfin state file → USPS (Columbia = D.C. in this dataset). */
  const STATE_NAME_TO_STUSPS = {
    Alabama: "AL",
    Alaska: "AK",
    Arizona: "AZ",
    Arkansas: "AR",
    California: "CA",
    Colorado: "CO",
    Connecticut: "CT",
    Delaware: "DE",
    Columbia: "DC",
    "District of Columbia": "DC",
    Florida: "FL",
    Georgia: "GA",
    Hawaii: "HI",
    Idaho: "ID",
    Illinois: "IL",
    Indiana: "IN",
    Iowa: "IA",
    Kansas: "KS",
    Kentucky: "KY",
    Louisiana: "LA",
    Maine: "ME",
    Maryland: "MD",
    Massachusetts: "MA",
    Michigan: "MI",
    Minnesota: "MN",
    Mississippi: "MS",
    Missouri: "MO",
    Montana: "MT",
    Nebraska: "NE",
    Nevada: "NV",
    "New Hampshire": "NH",
    "New Jersey": "NJ",
    "New Mexico": "NM",
    "New York": "NY",
    "North Carolina": "NC",
    "North Dakota": "ND",
    Ohio: "OH",
    Oklahoma: "OK",
    Oregon: "OR",
    Pennsylvania: "PA",
    "Rhode Island": "RI",
    "South Carolina": "SC",
    "South Dakota": "SD",
    Tennessee: "TN",
    Texas: "TX",
    Utah: "UT",
    Vermont: "VT",
    Virginia: "VA",
    Washington: "WA",
    "West Virginia": "WV",
    Wisconsin: "WI",
    Wyoming: "WY",
  };

  const fmtMoney = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });

  const errorBanner = document.getElementById("error-banner");

  function showError(message) {
    errorBanner.textContent = message;
    errorBanner.classList.add("visible");
  }

  /** @param {string} id */
  function fipsToState(id) {
    const fips = String(id).padStart(2, "0");
    return FIPS_TO_STUSPS[fips] ?? null;
  }

  /** FIPS numeric code (as in us-atlas) → USPS */
  const FIPS_TO_STUSPS = {
    "01": "AL",
    "02": "AK",
    "04": "AZ",
    "05": "AR",
    "06": "CA",
    "08": "CO",
    "09": "CT",
    "10": "DE",
    "11": "DC",
    "12": "FL",
    "13": "GA",
    "15": "HI",
    "16": "ID",
    "17": "IL",
    "18": "IN",
    "19": "IA",
    "20": "KS",
    "21": "KY",
    "22": "LA",
    "23": "ME",
    "24": "MD",
    "25": "MA",
    "26": "MI",
    "27": "MN",
    "28": "MS",
    "29": "MO",
    "30": "MT",
    "31": "NE",
    "32": "NV",
    "33": "NH",
    "34": "NJ",
    "35": "NM",
    "36": "NY",
    "37": "NC",
    "38": "ND",
    "39": "OH",
    "40": "OK",
    "41": "OR",
    "42": "PA",
    "44": "RI",
    "45": "SC",
    "46": "SD",
    "47": "TN",
    "48": "TX",
    "49": "UT",
    "50": "VT",
    "51": "VA",
    "53": "WA",
    "54": "WV",
    "55": "WI",
    "56": "WY",
    "72": "PR",
  };

  /**
   * @param {Record<string, string>[]} rows from d3.tsvParse
   * @returns {Map<string, Map<string, number>>} month ISO → (USPS → median sale price)
   */
  function buildStatePricesByMonth(rows) {
    const monthKey = "Month of Period End";
    const priceKey = "Median Sale Price";
    const parseMonth = d3.utcParse("%B %Y");
    const fmtPeriod = d3.utcFormat("%Y-%m-01");

    /** @type {Map<string, Map<string, number>>} */
    const byMonth = new Map();
    for (const d of rows) {
      const name = d.Region?.trim();
      const monthRaw = d[monthKey]?.trim();
      const rawPrice = d[priceKey]?.trim();
      if (!name || !monthRaw || !rawPrice) continue;
      const st = STATE_NAME_TO_STUSPS[name];
      if (!st) continue;
      const dt = parseMonth(monthRaw.replace(/\s+/g, " "));
      if (!dt) continue;
      const period = fmtPeriod(dt);
      const price = parsePriceShorthand(rawPrice);
      if (!Number.isFinite(price) || price <= 0) continue;
      if (!byMonth.has(period)) byMonth.set(period, new Map());
      byMonth.get(period).set(st, price);
    }
    return byMonth;
  }

  async function main() {
    const [us, tsvText] = await Promise.all([d3.json(US_TOPO), loadRedfinTsv(REDFIN_CSV)]);

    const rows = d3.tsvParse(tsvText);
    const byMonth = buildStatePricesByMonth(rows);
    const periods = Array.from(byMonth.keys()).sort();

    if (periods.length === 0) {
      showError(
        "No usable rows in redfin_single_family_homes_state.csv (encoding, columns, or prices)."
      );
      return;
    }

    const states = topojson.feature(us, us.objects.states);
    const nation = topojson.mesh(us, us.objects.states, (a, b) => a !== b);

    const width = 960;
    const height = 520;

    const projection = d3.geoAlbersUsa().precision(0.1);
    const path = d3.geoPath().projection(projection);

    projection.fitExtent(
      [
        [8, 8],
        [width - 8, height - 8],
      ],
      states
    );

    const wrap = d3.select("#map-wrap");
    wrap.html("");
    const svg = wrap
      .append("svg")
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "img")
      .attr("aria-label", "Map of the United States");

    const g = svg.append("g");

    g.append("path")
      .datum(nation)
      .attr("fill", "none")
      .attr("stroke", "#2d3a4d")
      .attr("stroke-width", 0.9)
      .attr("d", path);

    const statePaths = g
      .append("g")
      .attr("class", "states")
      .selectAll("path")
      .data(states.features)
      .join("path")
      .attr("class", "state no-data")
      .attr("d", path);

    const slider = document.getElementById("period-slider");
    const readout = document.getElementById("period-readout");
    slider.min = "0";
    slider.max = String(periods.length - 1);
    slider.value = String(periods.length - 1);

    let globalMin = Infinity;
    let globalMax = -Infinity;
    for (const m of byMonth.values()) {
      for (const v of m.values()) {
        if (v < globalMin) globalMin = v;
        if (v > globalMax) globalMax = v;
      }
    }
    if (!Number.isFinite(globalMin) || !Number.isFinite(globalMax)) {
      globalMin = 0;
      globalMax = 1;
    }

    const color = d3
      .scaleSequential(d3.interpolateYlOrRd)
      .domain([globalMin, globalMax]);

    const legendBar = document.getElementById("legend-bar");
    const legendLow = document.getElementById("legend-low");
    const legendHigh = document.getElementById("legend-high");
    const nStops = 12;
    legendBar.style.background = `linear-gradient(90deg, ${d3.range(0, nStops + 1)
      .map((i) => {
        const t = i / nStops;
        return color(globalMin + t * (globalMax - globalMin));
      })
      .join(", ")})`;
    legendLow.textContent = fmtMoney.format(globalMin);
    legendHigh.textContent = fmtMoney.format(globalMax);

    const tooltip = document.getElementById("tooltip");

    function periodIndex() {
      return Math.min(periods.length - 1, Math.max(0, Number(slider.value)));
    }

    function renderFrame() {
      const i = periodIndex();
      const period = periods[i];
      readout.textContent = new Date(period + "T12:00:00Z").toLocaleDateString(
        "en-US",
        { month: "long", year: "numeric", timeZone: "UTC" }
      );
      const mapForMonth = byMonth.get(period) ?? new Map();

      statePaths.each(function (d) {
        const feature = d.feature ?? d;
        const id = feature.id;
        const st = fipsToState(id);
        const pathEl = d3.select(this);
        if (!st) {
          pathEl.attr("class", "state no-data").attr("fill", "#2a3340").datum({ feature });
          return;
        }
        const price = mapForMonth.get(st);
        if (price == null) {
          pathEl.attr("class", "state no-data").attr("fill", "#2a3340").datum({ feature, st });
        } else {
          pathEl
            .attr("class", "state")
            .attr("fill", color(price))
            .datum({ feature, st, price });
        }
      });
    }

    statePaths
      .on("mousemove", (event, d) => {
        const feature = d.feature ?? d;
        const st = d.st ?? fipsToState(feature.id);
        if (!st) return;
        const i = periodIndex();
        const period = periods[i];
        const price = byMonth.get(period)?.get(st);
        tooltip.classList.add("visible");
        tooltip.style.left = `${event.clientX + 14}px`;
        tooltip.style.top = `${event.clientY + 14}px`;
        if (price == null) {
          tooltip.innerHTML = `<div class="tt-title">${st}</div><div class="tt-muted">No data this month</div>`;
        } else {
          tooltip.innerHTML = `<div class="tt-title">${st}</div><div>${fmtMoney.format(
            price
          )}</div><div class="tt-muted">Median sale price (state)</div>`;
        }
      })
      .on("mouseleave", () => tooltip.classList.remove("visible"));

    slider.addEventListener("input", renderFrame);
    renderFrame();
  }

  main().catch((err) => {
    console.error(err);
    showError(
      `Could not load data or map. From the repo root run: python3 viz/serve_viz.py then open http://127.0.0.1:8765/viz/index.html. (${err?.message ?? err})`
    );
  });
})();
