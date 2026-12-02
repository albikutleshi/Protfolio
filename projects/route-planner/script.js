/* Smart Route Planner demo. Upstream project by Albi Kutleshi.
 * This standalone copy keeps its Leaflet/OSRM mapping features and fixes lifecycle handling.
 * No location access, persistence, automatic route request, or fabricated fallback route.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const status = $("status");
  const form = $("coordinate-form");
  form.noValidate = true;
  const setStatus = (message, kind = "info") => {
    status.textContent = message;
    status.dataset.kind = kind;
  };
  if (!window.L || !L.Routing || !L.Routing.osrmv1) {
    setStatus(
      "The map libraries could not be loaded. Refresh the page to try again.",
      "error",
    );
    form.addEventListener("submit", (event) => event.preventDefault());
    document.querySelectorAll("main button, main input").forEach((element) => {
      element.disabled = true;
    });
    return;
  }

  const state = {
    start: null,
    end: null,
    stops: [],
    mode: "start",
    generation: 0,
    pending: null,
    requested: false,
  };
  const pointNames = { start: "Start", end: "Destination", stop: "Stop" };
  const modeNames = { start: "start", end: "destination", stop: "stop" };
  const map = L.map("map", { zoomControl: false }).setView([42.66, 21.17], 13);
  L.control.zoom({ zoomInTitle: "Zoom in", zoomOutTitle: "Zoom out" }).addTo(map);
  const streets = L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
    },
  ).addTo(map);
  const topographic = L.tileLayer(
    "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    {
      maxZoom: 17,
      attribution:
        'Data: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>, <a href="https://www2.jpl.nasa.gov/srtm/" target="_blank" rel="noopener noreferrer">SRTM</a> | Map: &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC-BY-SA</a>)',
    },
  );
  const layers = L.control
    .layers({ Streets: streets, Topographic: topographic })
    .addTo(map);
  const layersToggle = layers
    .getContainer()
    .querySelector(".leaflet-control-layers-toggle");
  if (layersToggle) {
    layersToggle.title = "Choose map layer";
    layersToggle.setAttribute("aria-label", "Choose map layer");
  }
  const tileStatus = document.createElement("p");
  tileStatus.className = "map-caption";
  tileStatus.setAttribute("role", "status");
  tileStatus.hidden = true;
  $("map").after(tileStatus);
  [streets, topographic].forEach((layer) => {
    layer.on("tileerror", () => {
      tileStatus.textContent =
        "Some map tiles could not be loaded. Try again or switch map layers.";
      tileStatus.hidden = false;
    });
  });
  map.on("baselayerchange", () => {
    tileStatus.hidden = true;
  });
  const selectedMarkers = L.layerGroup().addTo(map);
  const routeLines = L.layerGroup().addTo(map);
  const poiMarkers = L.layerGroup().addTo(map);
  const router = L.Routing.osrmv1({
    serviceUrl: "https://router.project-osrm.org/route/v1",
    profile: "driving",
    timeout: 15000,
    routingOptions: { alternatives: false, steps: false },
  });

  function clearEstimates() {
    $("distance").textContent = "—";
    $("time").textContent = "—";
    $("estimates").setAttribute("aria-busy", "false");
  }
  function invalidate() {
    // Increment before abort: a synchronous abort callback must also be obsolete.
    state.generation += 1;
    const oldRequest = state.pending;
    state.pending = null;
    if (oldRequest && typeof oldRequest.abort === "function")
      oldRequest.abort();
    routeLines.clearLayers();
    clearEstimates();
    $("find-route").disabled = false;
  }
  function icon(kind, text) {
    // Only our fixed labels/indices enter this HTML, never external route data.
    return L.divIcon({
      className: "point-icon",
      html: '<span class="point-dot ' + kind + '">' + text + "</span>",
      iconSize: kind === "poi" ? [25, 25] : [30, 30],
      iconAnchor: kind === "poi" ? [12.5, 12.5] : [15, 15],
    });
  }
  function labelFor(kind, index) {
    return kind === "stop" ? "Ndalesa " + (index + 1) : pointNames[kind];
  }
  function pointsInOrder() {
    return [state.start, ...state.stops, state.end].filter(Boolean);
  }
  function setPoint(kind, latlng) {
    if (kind === "stop") state.stops.push({ lat: latlng.lat, lng: latlng.lng });
    else state[kind] = { lat: latlng.lat, lng: latlng.lng };
    invalidate();
    renderPoints();
    setStatus(
      "Point added. " +
        (state.start && state.end
          ? "Select “Get route” to request an estimate."
          : "Add a start and destination."),
    );
  }
  function renderPoints() {
    selectedMarkers.clearLayers();
    const list = $("point-list");
    list.replaceChildren();
    const entries = [];
    if (state.start)
      entries.push({ kind: "start", point: state.start, index: 0 });
    state.stops.forEach((point, index) =>
      entries.push({ kind: "stop", point, index }),
    );
    if (state.end) entries.push({ kind: "end", point: state.end, index: 0 });
    if (!entries.length) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "No points selected yet.";
      list.append(empty);
    }
    entries.forEach(({ kind, point, index }) => {
      const name = labelFor(kind, index);
      const marker = L.marker([point.lat, point.lng], {
        draggable: true,
        keyboard: true,
        title: name + " · drag to move",
        icon: icon(
          kind,
          kind === "start" ? "S" : kind === "end" ? "E" : String(index + 1),
        ),
      }).addTo(selectedMarkers);
      const markerElement = marker.getElement();
      if (markerElement)
        markerElement.setAttribute(
          "aria-label",
          name + " · " + point.lat.toFixed(5) + ", " + point.lng.toFixed(5),
        );
      marker.bindPopup(name);
      marker.on("dragstart", () => {
        invalidate();
        setStatus("Moving " + name.toLowerCase() + ".");
      });
      marker.on("dragend", () => {
        const moved = marker.getLatLng();
        if (kind === "stop")
          state.stops[index] = { lat: moved.lat, lng: moved.lng };
        else state[kind] = { lat: moved.lat, lng: moved.lng };
        renderPoints();
        if (state.requested && state.start && state.end) requestRoute();
        else
          setStatus(
            "Point updated. Select “Get route” after adding a start and destination.",
          );
      });
      const row = document.createElement("li");
      const text = document.createElement("span");
      text.textContent = name;
      const coordinates = document.createElement("small");
      coordinates.textContent =
        point.lat.toFixed(5) + ", " + point.lng.toFixed(5);
      text.append(coordinates);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-point";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + name.toLowerCase());
      remove.addEventListener("click", () => {
        invalidate();
        if (kind === "stop") state.stops.splice(index, 1);
        else state[kind] = null;
        renderPoints();
        setStatus("Point removed. Request a new route after making changes.");
        $("find-route").focus();
      });
      row.append(text, remove);
      list.append(row);
    });
  }
  function validRoute(route) {
    return (
      route &&
      route.summary &&
      Number.isFinite(route.summary.totalDistance) &&
      route.summary.totalDistance >= 0 &&
      Number.isFinite(route.summary.totalTime) &&
      route.summary.totalTime >= 0 &&
      Array.isArray(route.coordinates) &&
      route.coordinates.length >= 2 &&
      route.coordinates.length <= 200000 &&
      route.coordinates.every(
        (p) =>
          Number.isFinite(p.lat) &&
          Math.abs(p.lat) <= 90 &&
          Number.isFinite(p.lng) &&
          Math.abs(p.lng) <= 180,
      )
    );
  }
  function renderGradient(coordinates) {
    routeLines.clearLayers();
    // Keep every coordinate, but bound the number of SVG paths on long routes.
    const stride = Math.max(1, Math.ceil((coordinates.length - 1) / 120));
    for (let i = 0; i < coordinates.length - 1; i += stride) {
      const fraction = i / Math.max(1, coordinates.length - 2);
      const red = Math.round(23 + fraction * 178);
      const green = Math.round(131 - fraction * 60);
      L.polyline(
        coordinates.slice(i, Math.min(i + stride + 1, coordinates.length)),
        {
          color: "rgb(" + red + "," + green + ",45)",
          weight: 6,
          opacity: 0.95,
          interactive: false,
        },
      ).addTo(routeLines);
    }
  }
  function requestRoute() {
    invalidate();
    if (!state.start || !state.end) {
      setStatus(
        "Add a start and destination before requesting a route.",
        "error",
      );
      return;
    }
    state.requested = true;
    const generation = state.generation;
    const waypoints = pointsInOrder().map((point) =>
      L.Routing.waypoint(L.latLng(point.lat, point.lng)),
    );
    setStatus("Requesting route from OSRM…", "loading");
    $("estimates").setAttribute("aria-busy", "true");
    $("find-route").disabled = true;
    try {
      const pending = router.route(waypoints, (error, routes) => {
        if (generation !== state.generation) return;
        state.pending = null;
        $("find-route").disabled = false;
        $("estimates").setAttribute("aria-busy", "false");
        if (error || !routes || !validRoute(routes[0])) {
          routeLines.clearLayers();
          clearEstimates();
          const noRoute =
            error &&
            (error.status === "NoRoute" || error.status === "NoSegment");
          setStatus(
            noRoute
              ? "No driving route was found between these points. Try different points."
              : "The route could not be calculated. OSRM may be unavailable or the connection may have failed. Try again.",
            "error",
          );
          return;
        }
        const route = routes[0];
        renderGradient(route.coordinates);
        $("distance").textContent =
          (route.summary.totalDistance / 1000).toFixed(2) + " km";
        $("time").textContent =
          Math.ceil(route.summary.totalTime / 60) + " min";
        setStatus(
          "Route calculated: " +
            $("distance").textContent +
            ", about " +
            $("time").textContent +
            ". Driving estimate; live traffic is not included.",
          "success",
        );
        map.fitBounds(L.latLngBounds(route.coordinates), {
          padding: [30, 30],
          maxZoom: 15,
        });
      });
      // Handles even a synchronous adapter callback without retaining a completed request.
      if (generation === state.generation && status.dataset.kind === "loading")
        state.pending = pending;
    } catch (error) {
      if (generation !== state.generation) return;
      state.pending = null;
      $("find-route").disabled = false;
      clearEstimates();
      routeLines.clearLayers();
      setStatus(
        "The routing service could not be started. Try again in a moment.",
        "error",
      );
    }
  }

  document.querySelectorAll('input[name="mode"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      if (radio.checked) {
        state.mode = radio.value;
        $("mode-label").textContent = "Adding: " + modeNames[state.mode];
      }
    });
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const lat = $("latitude").value.trim();
    const lng = $("longitude").value.trim();
    if (!lat || !Number.isFinite(Number(lat)) || Math.abs(Number(lat)) > 90) {
      setStatus("Enter a latitude between −90 and 90.", "error");
      $("latitude").focus();
      return;
    }
    if (!lng || !Number.isFinite(Number(lng)) || Math.abs(Number(lng)) > 180) {
      setStatus("Enter a longitude between −180 and 180.", "error");
      $("longitude").focus();
      return;
    }
    setPoint(state.mode, { lat: Number(lat), lng: Number(lng) });
    map.panTo([Number(lat), Number(lng)]);
  });
  map.on("click", (event) => setPoint(state.mode, event.latlng));
  $("find-route").addEventListener("click", requestRoute);
  $("reset-map").addEventListener("click", () => {
    invalidate();
    state.start = null;
    state.end = null;
    state.stops = [];
    state.mode = "start";
    state.requested = false;
    document.querySelector('input[name="mode"][value="start"]').checked = true;
    $("mode-label").textContent = "Adding: start";
    form.reset();
    renderPoints();
    setStatus(
      "Points and route cleared. Points of interest remain on the map. Add a start.",
    );
  });
  const pois = [
    {
      name: "Zahir Pajaziti Square",
      lat: 42.666,
      lng: 21.165,
      info: "Sample point of interest",
    },
    {
      name: "National Library of Kosovo",
      lat: 42.667,
      lng: 21.174,
      info: "Sample point of interest",
    },
    {
      name: "University of Pristina",
      lat: 42.661,
      lng: 21.167,
      info: "Sample point of interest",
    },
    {
      name: "ETC Shopping Center",
      lat: 42.667,
      lng: 21.16,
      info: "Sample point of interest",
    },
  ];
  pois.forEach((poi) => {
    const content = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = poi.name;
    const info = document.createElement("p");
    info.textContent = poi.info + ". Stops are used in the order you add them.";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "poi-route";
    button.textContent = "Get a route here";
    button.addEventListener("click", () => {
      if (!state.start) {
        setStatus(
          "Add a start to get a route to this point of interest.",
          "error",
        );
        map.closePopup();
        $("latitude").focus();
        return;
      }
      setPoint("end", poi);
      map.closePopup();
      requestRoute();
    });
    content.append(name, info, button);
    L.marker([poi.lat, poi.lng], {
      icon: icon("poi", "P"),
      title: poi.name,
      keyboard: true,
    })
      .addTo(poiMarkers)
      .bindPopup(content);
  });
  renderPoints();
  // ResizeObserver also handles a portfolio embed becoming visible or changing size.
  if (typeof ResizeObserver !== "undefined")
    new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(
      $("map"),
    );
  window.addEventListener("pagehide", () => {
    invalidate();
  });
})();
