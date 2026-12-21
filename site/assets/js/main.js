// Pro-Lec site scripts: footer year, project filters, analytics consent, enquiry form, quote form.
(function () {
  "use strict";

  // Footer year
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  // Project filters (projects.html)
  var filterBtns = document.querySelectorAll("[data-filter]");
  filterBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var cat = btn.getAttribute("data-filter");
      filterBtns.forEach(function (b) {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      document.querySelectorAll(".project-item").forEach(function (item) {
        var show = cat === "all" || item.getAttribute("data-category") === cat;
        item.classList.toggle("d-none-filter", !show);
      });
    });
  });

  // The GitHub Pages preview cannot run PHP, so the forms only work on the live site.
  var isPreview = /github\.io$/.test(window.location.hostname);

  function statusFn(el) {
    return function (kind, msg) {
      el.className = "alert mt-3 mb-0 alert-" + kind;
      el.textContent = msg;
      el.hidden = false;
    };
  }

  // ---- Analytics + cookie consent (Q-002 add-on) ---------------------------------------------
  // Google Analytics 4 only loads after the visitor clicks Accept. While GA_ID is the placeholder,
  // or on the GitHub Pages preview / localhost, there is no banner and nothing is loaded.
  var GA_ID = "G-XXXXXXXXXX";               // Pro-Lec's GA4 measurement ID (Admin > Data streams)
  var CONSENT_KEY = "prolec-cookie-consent";
  var CONSENT_DAYS = 365;                   // ask again after a year
  var analyticsOn = GA_ID !== "G-XXXXXXXXXX" && /^G-[A-Z0-9]+$/.test(GA_ID) &&
    /(^|\.)prolecconstruction\.co\.za$/.test(window.location.hostname);
  var gaLoaded = false;

  function getConsent() {
    try {
      var c = JSON.parse(window.localStorage.getItem(CONSENT_KEY));
      if (c && (c.v === "granted" || c.v === "denied") && Date.now() - c.t < CONSENT_DAYS * 864e5) return c.v;
    } catch (err) { /* storage blocked or bad value */ }
    return null;
  }
  function saveConsent(v) {
    try { window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ v: v, t: Date.now() })); } catch (err) { /* ignore */ }
  }
  function loadAnalytics() {
    if (gaLoaded) return;
    gaLoaded = true;
    window["ga-disable-" + GA_ID] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID);
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA_ID);
    document.head.appendChild(s);
  }
  function stopAnalytics() {
    gaLoaded = false;
    window["ga-disable-" + GA_ID] = true;
    // Remove Google Analytics cookies (_ga, _ga_XXXX) set on this domain
    document.cookie.split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (!/^_ga/.test(name)) return;
      ["", window.location.hostname, "." + window.location.hostname.replace(/^www\./, "")].forEach(function (d) {
        document.cookie = name + "=; Max-Age=0; path=/" + (d ? "; domain=" + d : "");
      });
    });
  }
  // Count an action (no personal details are ever sent)
  function track(name, params) {
    if (gaLoaded && window.gtag) window.gtag("event", name, params || {});
  }

  var banner = null;
  function showBanner() {
    if (!banner) {
      banner = document.createElement("div");
      banner.className = "cookie-banner";
      banner.setAttribute("role", "region");
      banner.setAttribute("aria-label", "Cookie choice");
      banner.innerHTML =
        '<p class="mb-0">We use Google Analytics cookies to count visits and enquiries, so we can see how people find us. ' +
        'They only run if you accept. <a href="privacy.html#cookies">Read more</a>.</p>' +
        '<div class="cookie-actions">' +
        '<button type="button" class="btn btn-cookie" data-consent="denied">Reject</button>' +
        '<button type="button" class="btn btn-cookie" data-consent="granted">Accept</button></div>';
      banner.addEventListener("click", function (e) {
        var v = e.target.getAttribute("data-consent");
        if (!v) return;
        saveConsent(v);
        if (v === "granted") loadAnalytics(); else stopAnalytics();
        banner.hidden = true;
      });
      document.body.appendChild(banner);
    }
    banner.hidden = false;
    banner.querySelector("button").focus({ preventScroll: true });
  }

  document.querySelectorAll("[data-cookie-settings]").forEach(function (link) {
    if (!analyticsOn) return;                 // falls back to the privacy notice
    link.addEventListener("click", function (e) {
      e.preventDefault();
      showBanner();
    });
  });

  if (analyticsOn) {
    var choice = getConsent();
    if (choice === "granted") loadAnalytics();
    else if (choice === null) showBanner();

    // Taps on phone numbers and WhatsApp buttons, counted separately
    document.addEventListener("click", function (e) {
      var a = e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      var href = a.getAttribute("href");
      if (/^tel:/i.test(href)) track("phone_tap", { phone_number: href.replace(/^tel:/i, ""), page: window.location.pathname });
      else if (/wa\.me\//i.test(href)) track("whatsapp_tap", { page: window.location.pathname });
    });
  }

  // ---- Enquiry form (contact.html) ----------------------------------------------------------
  var form = document.getElementById("enquiry-form");
  if (form) {
    var showStatus = statusFn(document.getElementById("form-status"));
    var submitBtn = form.querySelector("button[type=submit]");

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!form.checkValidity()) {
        form.classList.add("was-validated");
        return;
      }
      // Honeypot: bots fill hidden fields, people don't.
      if (form.querySelector("[name=_gotcha]").value) return;
      if (isPreview) {
        showStatus("warning", "The enquiry form only works on the live site. Please call or WhatsApp us in the meantime.");
        return;
      }

      submitBtn.disabled = true;
      fetch(form.action, {
        method: "POST",
        body: new FormData(form),
        headers: { Accept: "application/json" }
      })
        .then(function (res) {
          if (!res.ok) throw new Error("Request failed");
          var enquiryType = (form.querySelector("[name=enquiry_type]") || {}).value || "";
          form.reset();
          form.classList.remove("was-validated");
          showStatus("success", "Thank you, your message has been sent. The Pro-Lec team will be in touch soon.");
          track("contact_form_submit", { enquiry_type: enquiryType });
        })
        .catch(function () {
          showStatus("danger", "Sorry, your message could not be sent. Please call or WhatsApp us instead.");
        })
        .finally(function () {
          submitBtn.disabled = false;
        });
    });
  }

  // ---- Quote request form (quote.html) ------------------------------------------------------
  var qForm = document.getElementById("quote-form");
  if (!qForm) return;

  var MAX_FILES = 10;
  var MAX_FILE = 15 * 1024 * 1024;
  var MAX_TOTAL = 40 * 1024 * 1024;
  var TYPES = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };
  var RESIZE_OVER = 1.5 * 1024 * 1024; // photos bigger than this are resized
  var MAX_SIDE = 2000;                 // longest side after resizing, in pixels

  var qStatus = statusFn(document.getElementById("quote-status"));
  var qSubmit = qForm.querySelector("button[type=submit]");
  var qSubmitHtml = qSubmit.innerHTML;
  var fileInput = document.getElementById("q-files");
  var fileList = document.getElementById("file-list");
  var fileError = document.getElementById("file-error");
  var visitError = document.getElementById("visit-error");
  var progress = document.getElementById("upload-progress");
  var progressBar = progress.querySelector(".progress-bar");
  var picked = [];    // {blob, name, size}
  var pending = 0;    // photos still being resized

  function mb(bytes) {
    return bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1048576).toFixed(1) + " MB";
  }
  function totalSize() {
    return picked.reduce(function (t, f) { return t + f.size; }, 0);
  }
  function showFileError(msg) {
    fileError.textContent = msg;
    fileError.hidden = !msg;
  }
  function setBusy(busy, label) {
    qSubmit.disabled = busy;
    qSubmit.innerHTML = busy ? '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>' + label : qSubmitHtml;
  }

  function renderFiles() {
    fileList.innerHTML = "";
    picked.forEach(function (f, i) {
      var li = document.createElement("li");
      var icon = document.createElement("i");
      icon.className = "bi " + (f.name.slice(-4) === ".pdf" ? "bi-file-earmark-pdf" : "bi-file-earmark-image");
      icon.setAttribute("aria-hidden", "true");
      var name = document.createElement("span");
      name.className = "file-name";
      name.textContent = f.name;
      var size = document.createElement("span");
      size.className = "file-size";
      size.textContent = mb(f.size);
      var rm = document.createElement("button");
      rm.type = "button";
      rm.className = "file-remove";
      rm.setAttribute("aria-label", "Remove " + f.name);
      rm.innerHTML = '<i class="bi bi-x-lg" aria-hidden="true"></i>';
      rm.addEventListener("click", function () {
        picked.splice(i, 1);
        showFileError("");
        renderFiles();
      });
      li.append(icon, name, size, rm);
      fileList.appendChild(li);
    });
    if (picked.length) {
      var sum = document.createElement("li");
      sum.className = "file-total";
      sum.textContent = picked.length + " of " + MAX_FILES + " files, " + mb(totalSize()) + " of 40 MB";
      fileList.appendChild(sum);
    }
  }

  // Shrink a large photo to at most MAX_SIDE px as JPEG. Resolves with the original on any failure.
  function resizePhoto(file) {
    if (file.size <= RESIZE_OVER || !window.createImageBitmap) return Promise.resolve(file);
    return createImageBitmap(file, { imageOrientation: "from-image" })
      .catch(function () { return createImageBitmap(file); })
      .then(function (bmp) {
        var scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(bmp.width * scale);
        canvas.height = Math.round(bmp.height * scale);
        var ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; // transparent PNG areas become white, not black
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
        if (bmp.close) bmp.close();
        return new Promise(function (resolve) {
          canvas.toBlob(function (blob) {
            if (!blob || blob.size >= file.size) return resolve(file);
            blob.name = file.name.replace(/\.(png|jpe?g)$/i, "") + ".jpg";
            resolve(blob);
          }, "image/jpeg", 0.85);
        });
      })
      .catch(function () { return file; });
  }

  fileInput.addEventListener("change", function () {
    var files = Array.prototype.slice.call(fileInput.files);
    fileInput.value = ""; // allow picking the same file again after removing it
    showFileError("");
    files.forEach(function (file) {
      var ext = (file.name.split(".").pop() || "").toLowerCase();
      if (!TYPES[ext]) {
        showFileError('"' + file.name + '" is not accepted. Please choose PDF, JPG or PNG files.');
        return;
      }
      if (picked.length + pending >= MAX_FILES) {
        showFileError("You can attach up to " + MAX_FILES + " files. Paste a link for the rest.");
        return;
      }
      pending++;
      setBusy(true, "Preparing photos&hellip;");
      (ext === "pdf" ? Promise.resolve(file) : resizePhoto(file)).then(function (out) {
        pending--;
        var name = out.name || file.name;
        if (out.size > MAX_FILE) {
          showFileError('"' + file.name + '" is ' + mb(out.size) + ". Each file can be up to 15 MB. Paste a link to it instead.");
        } else if (totalSize() + out.size > MAX_TOTAL) {
          showFileError('Adding "' + file.name + '" would go over 40 MB in total. Paste a link to the larger files instead.');
        } else {
          picked.push({ blob: out, name: name, size: out.size });
        }
        renderFiles();
        if (!pending) setBusy(false);
      });
    });
  });

  // Preferred site visit: tomorrow onwards, no Sundays, Saturday slot on Saturdays only.
  function isoDate(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  var tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  var maxDate = new Date(); maxDate.setMonth(maxDate.getMonth() + 6);
  document.querySelectorAll('input[type=date][data-visit]').forEach(function (el) {
    el.min = isoDate(tomorrow);
    el.max = isoDate(maxDate);
  });

  function checkVisit(n, label) {
    var d = document.querySelector('input[data-visit="' + n + '"]').value;
    var s = document.querySelector('select[data-visit="' + n + '"]').value;
    if (!d && !s) return "";
    if (!d || !s) return "Please choose both a date and a time for your " + label + ", or leave both empty.";
    var date = new Date(d + "T12:00:00");
    var day = date.getDay(); // 0 = Sunday, 6 = Saturday
    if (d < isoDate(tomorrow)) return "Please choose a date from tomorrow onwards for your " + label + ".";
    if (d > isoDate(maxDate)) return "Please choose a date within the next 6 months for your " + label + ".";
    if (day === 0) return "We don't do site visits on Sundays. Please choose another day for your " + label + ".";
    if (day === 6 && s !== "saturday") return "On Saturdays only the morning slot is available (" + label + ").";
    if (day !== 6 && s === "saturday") return "The Saturday morning slot is only for Saturdays (" + label + ").";
    return "";
  }
  function validateVisits() {
    var msg = checkVisit(1, "first choice") || checkVisit(2, "second choice");
    visitError.textContent = msg;
    visitError.hidden = !msg;
    return !msg;
  }
  document.querySelectorAll("[data-visit]").forEach(function (el) {
    el.addEventListener("change", function () {
      // Picking a Saturday selects the Saturday slot for you.
      if (el.type === "date" && el.value && new Date(el.value + "T12:00:00").getDay() === 6) {
        document.querySelector('select[data-visit="' + el.dataset.visit + '"]').value = "saturday";
      }
      if (!visitError.hidden) validateVisits();
    });
  });

  // ---- Project address + map (Google Maps Platform) ----------------------------------------
  // Address suggestions (Places API New), a map with a draggable pin (Maps JavaScript API) and
  // naming a pinned spot (Geocoding API). Nothing loads from Google until the customer uses the
  // address field or taps "Use my location". Without a key, or if Google fails to load, the
  // address stays a normal typed field. The key is restricted to this website in Google Cloud.
  var MAPS_KEY = "YOUR_GOOGLE_MAPS_KEY";
  var MAP_ID = "DEMO_MAP_ID";          // replace with the Map ID created in Pro-Lec's project
  var addrInput = document.getElementById("q-address");
  var addrStatus = document.getElementById("address-status");
  var addrList = document.getElementById("address-results");
  var latInput = document.getElementById("q-lat");
  var lngInput = document.getElementById("q-lng");
  var clearPin = document.getElementById("clear-pin");
  var locBtn = document.getElementById("use-location");
  var mapEl = document.getElementById("address-map");
  var gm = null;                       // loaded Google libraries
  var gmLoading = null;
  var mapsOff = !mapEl || !MAPS_KEY || MAPS_KEY.indexOf("YOUR_") === 0;
  var map = null, marker = null, geocoder = null, sessionToken = null;
  var reverseTimer = null, suggestTimer = null, suggestSeq = 0;
  var options = [], active = -1;

  function addrMsg(msg) { addrStatus.textContent = msg; }
  // "12 Main Rd, Heldervue, Somerset West, 7130, South Africa" -> without the country
  function tidy(a) { return (a || "").replace(/,\s*South Africa$/, ""); }
  // A position may be a google.maps.LatLng (lat() / lng() methods) or a plain {lat, lng}
  function ll(p) { return typeof p.lat === "function" ? { lat: p.lat(), lng: p.lng() } : { lat: p.lat, lng: p.lng }; }

  function mapsUnavailable(msg) {
    mapsOff = true;
    closeList();
    if (mapEl) mapEl.hidden = true;
    if (locBtn) locBtn.hidden = true;
    if (msg) addrMsg(msg);
  }
  window.gm_authFailure = function () {
    mapsUnavailable("The map isn't available right now. Your typed address will still be sent.");
  };

  function loadMaps() {
    if (mapsOff) return Promise.reject(new Error("maps off"));
    if (gmLoading) return gmLoading;
    gmLoading = new Promise(function (resolve, reject) {
      window.__plMapsReady = resolve;
      var s = document.createElement("script");
      s.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(MAPS_KEY) +
        "&v=weekly&loading=async&language=en&region=ZA&callback=__plMapsReady";
      s.async = true;
      s.onerror = function () { reject(new Error("load failed")); };
      document.head.appendChild(s);
    }).then(function () {
      return Promise.all([
        google.maps.importLibrary("maps"), google.maps.importLibrary("marker"),
        google.maps.importLibrary("places"), google.maps.importLibrary("geocoding")
      ]);
    }).then(function (libs) {
      gm = { Map: libs[0].Map, Marker: libs[1].AdvancedMarkerElement,
             Token: libs[2].AutocompleteSessionToken, Suggest: libs[2].AutocompleteSuggestion,
             Geocoder: libs[3].Geocoder };
      if (mapsOff) throw new Error("auth failed");
      geocoder = new gm.Geocoder();
      sessionToken = new gm.Token();
      mapEl.hidden = false;
      map = new gm.Map(mapEl, {
        center: { lat: -33.93, lng: 18.6 }, zoom: 9, mapId: MAP_ID,          // Cape Town area
        gestureHandling: "cooperative", clickableIcons: false,
        streetViewControl: false, mapTypeControl: false, fullscreenControl: false
      });
      map.addListener("click", function (e) {
        // Zoomed out, a tap is only roughly placed: zoom in so the pin can be fine-tuned
        setPin(e.latLng.lat(), e.latLng.lng(), map.getZoom() < 15 ? 17 : 0);
        lookupPin(e.latLng.lat(), e.latLng.lng());
      });
      return gm;
    }).catch(function (err) {
      mapsUnavailable("The map isn't available right now. Your typed address will still be sent.");
      throw err;
    });
    return gmLoading;
  }

  function setPin(lat, lng, zoom) {
    if (!marker) {
      marker = new gm.Marker({ map: map, position: { lat: lat, lng: lng }, gmpDraggable: true,
                               title: "Project location (drag to move)" });
      var onDrag = function () {
        var p = ll(marker.position);
        setPin(p.lat, p.lng);
        lookupPin(p.lat, p.lng);
      };
      marker.addListener("dragend", onDrag);            // both names are in Google's docs;
      marker.addEventListener("gmp-dragend", onDrag);   // lookupPin is debounced, so twice is harmless
    } else {
      marker.position = { lat: lat, lng: lng };
      if (!marker.map) marker.map = map;
    }
    latInput.value = lat.toFixed(6);
    lngInput.value = lng.toFixed(6);
    if (zoom) { map.setCenter({ lat: lat, lng: lng }); map.setZoom(zoom); }
    clearPin.hidden = false;
  }
  // Name the pinned spot; fill the address box only if the customer hasn't typed one
  function lookupPin(lat, lng) {
    clearTimeout(reverseTimer);
    reverseTimer = setTimeout(function () {
      geocoder.geocode({ location: { lat: lat, lng: lng }, fulfillOnZeroResults: true }).then(function (res) {
        var name = res.results && res.results[0] ? tidy(res.results[0].formatted_address) : "";
        if (!name) { addrMsg("Pin placed."); return; }
        if (!addrInput.value.trim()) addrInput.value = name;
        addrMsg("Pin placed near: " + name);
      }).catch(function () { addrMsg("Pin placed."); });
    }, 700);
  }

  // ---- Suggestions list (combobox) ----
  function closeList() {
    addrList.hidden = true;
    addrList.innerHTML = "";
    options = []; active = -1;
    addrInput.setAttribute("aria-expanded", "false");
    addrInput.removeAttribute("aria-activedescendant");
  }
  function highlight(i) {
    active = i;
    options.forEach(function (o, n) { o.el.setAttribute("aria-selected", n === i ? "true" : "false"); });
    if (i >= 0) {
      addrInput.setAttribute("aria-activedescendant", options[i].el.id);
      options[i].el.scrollIntoView({ block: "nearest" });
    } else {
      addrInput.removeAttribute("aria-activedescendant");
    }
  }
  function showList(preds) {
    closeList();
    preds.forEach(function (p, i) {
      var li = document.createElement("li");
      li.id = "address-option-" + i;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      var main = p.mainText ? p.mainText.toString() : p.text.toString();
      var rest = p.secondaryText ? tidy(p.secondaryText.toString()) : "";
      li.textContent = main;
      if (rest) { var sm = document.createElement("small"); sm.textContent = rest; li.appendChild(sm); }
      // mousedown, not click, so the address box keeps focus
      li.addEventListener("mousedown", function (e) { e.preventDefault(); choose(i); });
      addrList.appendChild(li);
      options.push({ el: li, pred: p });
    });
    if (options.length) {
      addrList.hidden = false;
      addrInput.setAttribute("aria-expanded", "true");
    }
  }
  function suggest() {
    var q = addrInput.value.trim();
    if (q.length < 3 || mapsOff) { closeList(); return; }
    var seq = ++suggestSeq;
    loadMaps().then(function () {
      return gm.Suggest.fetchAutocompleteSuggestions({
        input: q, sessionToken: sessionToken, includedRegionCodes: ["za"], language: "en",
        locationBias: { west: 17.5, south: -35, east: 24.5, north: -31.5 }   // Western Cape first
      });
    }).then(function (res) {
      if (seq !== suggestSeq) return;            // a newer search is on its way
      var preds = (res.suggestions || []).map(function (s) { return s.placePrediction; }).filter(Boolean);
      showList(preds.slice(0, 5));
      if (!preds.length) addrMsg("No matching addresses found. Keep typing, or tap the map to place the pin. Your typed address will still be sent.");
      else addrMsg("");
    }).catch(function () { /* handled in loadMaps; typed address still works */ });
  }
  function choose(i) {
    var p = options[i] && options[i].pred;
    if (!p) return;
    var label = tidy(p.text.toString());
    addrInput.value = label;
    closeList();
    var place = p.toPlace();
    place.fetchFields({ fields: ["formattedAddress", "location"] }).then(function () {
      sessionToken = new gm.Token();             // the next search is a new session
      if (place.formattedAddress) addrInput.value = tidy(place.formattedAddress);
      if (place.location) {
        var p = ll(place.location);
        setPin(p.lat, p.lng, 17);
        addrMsg("Pin placed at: " + addrInput.value + ". Drag the pin if it's not quite right.");
      }
    }).catch(function () {
      sessionToken = new gm.Token();
      addrMsg("We couldn't place that address on the map. Your typed address will still be sent, or tap the map to place the pin.");
    });
  }

  if (mapsOff) {
    if (locBtn) locBtn.hidden = true;    // the typed address is enough
  } else {
    addrInput.addEventListener("focus", function () { loadMaps().catch(function () {}); });
    addrInput.addEventListener("input", function () {
      clearTimeout(suggestTimer);
      suggestTimer = setTimeout(suggest, 300);
    });
    addrInput.addEventListener("keydown", function (e) {
      var open = !addrList.hidden && options.length;
      if (e.key === "ArrowDown" && open) { e.preventDefault(); highlight((active + 1) % options.length); }
      else if (e.key === "ArrowUp" && open) { e.preventDefault(); highlight(active <= 0 ? options.length - 1 : active - 1); }
      else if (e.key === "Enter") {
        e.preventDefault();                       // never submit the whole form from this box
        if (open) choose(active >= 0 ? active : 0);
      }
      else if (e.key === "Escape" && open) { e.preventDefault(); closeList(); }
    });
    addrInput.addEventListener("blur", function () { setTimeout(closeList, 150); });

    if (!navigator.geolocation) locBtn.hidden = true;
    locBtn.addEventListener("click", function () {
      addrMsg("Finding your location\u2026");
      loadMaps().then(function () {
        navigator.geolocation.getCurrentPosition(function (pos) {
          setPin(pos.coords.latitude, pos.coords.longitude, 17);
          lookupPin(pos.coords.latitude, pos.coords.longitude);
        }, function () {
          addrMsg("We couldn't get your location. Check that location access is allowed, or tap the map instead.");
        }, { enableHighAccuracy: true, timeout: 15000 });
      }).catch(function () {});
    });

    clearPin.addEventListener("click", function () {
      if (marker) marker.map = null;
      latInput.value = lngInput.value = "";
      clearPin.hidden = true;
      addrMsg("Pin removed. Your typed address will be sent.");
    });
  }

  qForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var fieldsOk = qForm.checkValidity();
    var visitOk = validateVisits();
    if (!fieldsOk || !visitOk) {
      qForm.classList.add("was-validated");
      var first = qForm.querySelector("input:invalid, select:invalid, textarea:invalid") || (!visitOk && visitError);
      if (first) {
        first.scrollIntoView({ behavior: "smooth", block: "center" });
        if (first.focus) first.focus({ preventScroll: true });
      }
      return;
    }
    if (qForm.querySelector("[name=_gotcha]").value) return;
    if (pending) return;
    if (isPreview) {
      qStatus("warning", "The quote form only works on the live site. Please call or WhatsApp us in the meantime.");
      return;
    }

    var data = new FormData(qForm);
    picked.forEach(function (f) { data.append("files[]", f.blob, f.name); });

    setBusy(true, "Sending&hellip;");
    document.getElementById("quote-status").hidden = true;
    progress.hidden = !picked.length;
    progressBar.style.width = "0%";

    var xhr = new XMLHttpRequest();
    xhr.open("POST", qForm.action);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.timeout = 10 * 60 * 1000;
    xhr.upload.addEventListener("progress", function (ev) {
      if (!ev.lengthComputable) return;
      var pct = Math.round((ev.loaded / ev.total) * 100);
      progressBar.style.width = pct + "%";
      progress.setAttribute("aria-valuenow", pct);
    });
    xhr.onload = function () {
      var res = {};
      try { res = JSON.parse(xhr.responseText); } catch (err) { /* not JSON */ }
      if (xhr.status === 200 && res.ok) {
        document.getElementById("quote-ref").textContent = res.reference;
        if (res.visit) {
          var v = document.getElementById("quote-visit");
          v.textContent = "Requested site visit: " + res.visit + " (we'll contact you to confirm).";
          v.hidden = false;
        }
        track("quote_request_submit", {
          work_type: (qForm.querySelector("[name=work_type]") || {}).value || "",
          files_attached: picked.length,
          site_visit_requested: res.visit ? "yes" : "no"
        });
        qForm.hidden = true;
        var done = document.getElementById("quote-done");
        done.hidden = false;
        done.scrollIntoView({ behavior: "smooth", block: "center" });
        done.focus({ preventScroll: true });
        return;
      }
      fail(res.message || "Sorry, your request could not be sent.");
    };
    xhr.onerror = xhr.ontimeout = function () {
      fail("The connection was lost while sending. Please check your signal and try again.");
    };
    function fail(msg) {
      progress.hidden = true;
      setBusy(false);
      qStatus("danger", msg + " You can also call or WhatsApp us on 063 804 8504.");
    }
    xhr.send(data);
  });
})();
