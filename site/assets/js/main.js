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
