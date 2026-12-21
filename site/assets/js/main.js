// Pro-Lec site scripts: footer year, project filters, enquiry form, quote form.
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
          form.reset();
          form.classList.remove("was-validated");
          showStatus("success", "Thank you, your message has been sent. The Pro-Lec team will be in touch soon.");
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

  // ---- Project address + map (OpenStreetMap / Nominatim) ----------------------------------
  // Nominatim's free service allows about one request per second and no search-as-you-type,
  // so searching only happens when the customer taps "Find on map" (or presses Enter).
  var addrInput = document.getElementById("q-address");
  var addrStatus = document.getElementById("address-status");
  var addrResults = document.getElementById("address-results");
  var latInput = document.getElementById("q-lat");
  var lngInput = document.getElementById("q-lng");
  var clearPin = document.getElementById("clear-pin");
  var mapEl = document.getElementById("address-map");
  var NOMINATIM = "https://nominatim.openstreetmap.org/";
  var lastGeo = 0;

  function geo(path) {
    var wait = Math.max(0, lastGeo + 1100 - Date.now());
    lastGeo = Date.now() + wait;
    return new Promise(function (r) { setTimeout(r, wait); }).then(function () {
      return fetch(NOMINATIM + path + "&format=jsonv2&accept-language=en", { headers: { Accept: "application/json" } });
    }).then(function (res) {
      if (!res.ok) throw new Error("lookup failed");
      return res.json();
    });
  }
  function placeName(r) {
    // Drop the country and municipal ward names (e.g. "Cape Town Ward 15") to keep it readable
    return (r.display_name || "").split(", ").filter(function (part) {
      return part !== "South Africa" && !/\bWard \d+$/.test(part);
    }).join(", ");
  }
  // Plain street address from a lookup result, e.g. "12 Main Road, Heldervue, Somerset West"
  function streetAddress(r) {
    var a = r.address || {};
    var street = [a.house_number, a.road].filter(Boolean).join(" ");
    var parts = [street, a.suburb || a.neighbourhood || a.quarter, a.city || a.town || a.village || a.municipality];
    return parts.filter(function (p, i) { return p && parts.indexOf(p) === i; }).join(", ") || placeName(r);
  }
  function addrMsg(msg) { addrStatus.textContent = msg; }

  if (mapEl && window.L) {
    var map = L.map(mapEl, { scrollWheelZoom: false }).setView([-33.93, 18.6], 9);   // Cape Town area
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    }).addTo(map);
    var marker = null;
    var reverseTimer = null;

    var setPin = function (lat, lng, zoom) {
      if (!marker) {
        marker = L.marker([lat, lng], { draggable: true, title: "Project location (drag to move)" }).addTo(map);
        marker.on("dragend", function () {
          var p = marker.getLatLng();
          setPin(p.lat, p.lng);
          lookupPin(p.lat, p.lng);
        });
      } else {
        marker.setLatLng([lat, lng]);
      }
      latInput.value = lat.toFixed(6);
      lngInput.value = lng.toFixed(6);
      if (zoom) map.setView([lat, lng], zoom);
      clearPin.hidden = false;
    };
    // Name the pinned spot; fill the address box only if the customer hasn't typed one
    var lookupPin = function (lat, lng) {
      clearTimeout(reverseTimer);
      reverseTimer = setTimeout(function () {
        geo("reverse?lat=" + lat + "&lon=" + lng + "&zoom=18&addressdetails=1").then(function (r) {
          var name = streetAddress(r);
          if (!name) { addrMsg("Pin placed."); return; }
          if (!addrInput.value.trim()) addrInput.value = name;
          addrMsg("Pin placed near: " + name);
        }).catch(function () { addrMsg("Pin placed."); });
      }, 700);
    };

    map.on("click", function (e) {
      // Zoomed out, a tap is only roughly placed: zoom in so the customer can fine-tune the pin
      setPin(e.latlng.lat, e.latlng.lng, map.getZoom() < 15 ? 16 : 0);
      lookupPin(e.latlng.lat, e.latlng.lng);
    });

    var showResults = function (list) {
      addrResults.innerHTML = "";
      list.forEach(function (r) {
        var li = document.createElement("li");
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = placeName(r);
        b.addEventListener("click", function () {
          setPin(parseFloat(r.lat), parseFloat(r.lon), 17);
          addrResults.hidden = true;
          addrMsg("Pin placed at: " + placeName(r) + ". Drag the pin if it's not quite right.");
        });
        li.appendChild(b);
        addrResults.appendChild(li);
      });
      addrResults.hidden = false;
      addrResults.querySelector("button").focus();
    };

    var searchAddress = function () {
      var q = addrInput.value.trim();
      if (q.length < 3) { addrMsg("Type the street and suburb first."); addrInput.focus(); return; }
      addrResults.hidden = true;
      addrMsg("Searching\u2026");
      geo("search?q=" + encodeURIComponent(q) + "&countrycodes=za&limit=5&viewbox=17.5,-31.5,24.5,-35&bounded=0")
        .then(function (list) {
          if (!list.length) {
            addrMsg("We couldn't find that address on the map. Check the spelling, try just the street and suburb, or tap the map to place the pin. Your typed address will still be sent.");
          } else if (list.length === 1) {
            setPin(parseFloat(list[0].lat), parseFloat(list[0].lon), 17);
            addrMsg("Pin placed at: " + placeName(list[0]) + ". Drag the pin if it's not quite right.");
          } else {
            addrMsg("Choose the matching address:");
            showResults(list);
          }
        })
        .catch(function () {
          addrMsg("The map search isn't available right now. Your typed address will still be sent, or tap the map to place the pin.");
        });
    };

    document.getElementById("address-search").addEventListener("click", searchAddress);
    addrInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); searchAddress(); }
    });

    var locBtn = document.getElementById("use-location");
    if (!navigator.geolocation) locBtn.hidden = true;
    locBtn.addEventListener("click", function () {
      addrMsg("Finding your location\u2026");
      navigator.geolocation.getCurrentPosition(function (pos) {
        setPin(pos.coords.latitude, pos.coords.longitude, 17);
        lookupPin(pos.coords.latitude, pos.coords.longitude);
      }, function () {
        addrMsg("We couldn't get your location. Check that location access is allowed, or tap the map instead.");
      }, { enableHighAccuracy: true, timeout: 15000 });
    });

    clearPin.addEventListener("click", function () {
      if (marker) { map.removeLayer(marker); marker = null; }
      latInput.value = lngInput.value = "";
      clearPin.hidden = true;
      addrMsg("Pin removed. Your typed address will be sent.");
    });
  } else if (mapEl) {
    // Map library didn't load (offline / blocked): the typed address is enough
    mapEl.hidden = true;
    document.getElementById("address-search").hidden = true;
    document.getElementById("use-location").hidden = true;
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
